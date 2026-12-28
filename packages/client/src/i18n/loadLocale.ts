/**
 * Spec §25 З781: the English texts (17 kB transferred) come as a file of their own, so a player who reads Ukrainian does
 * not download them. main.tsx waits for the player's language before the first render; the switch in Settings keeps
 * the old language on screen until the new one is here.
 */
import { useEffect, useReducer, useRef } from 'react';
import { retryImport } from '../app/retryImport.ts';
import { addEnglish, localeReady, type Locale } from './i18n.ts';
import { localeStore, resolveLocale, useLocaleChoice } from './localeSettings.ts';

type English = { readonly en: Parameters<typeof addEnglish>[0] };

/**
 * WebKit and Firefox before 155 remember a module that failed to load and never fetch it again (retryImport.ts), so a
 * second try asks for the built file (`en-texts` in index.html) under another address. It imports nothing itself.
 */
async function importEnglish(): Promise<English> {
  try {
    return await import('./en.ts');
  } catch (e) {
    const file = document.querySelector('meta[name="en-texts"]')?.getAttribute('content');
    if (file == null) throw e;
    return (await import(/* @vite-ignore */ `${file}?again=${Date.now()}`)) as English;
  }
}

export async function loadLocale(
  locale: Locale,
  load: () => Promise<English> = importEnglish,
  waitsMs?: readonly number[],
): Promise<void> {
  if (localeReady(locale)) return;
  addEnglish((await retryImport(load, waitsMs)).en);
}

/**
 * The language to draw: the chosen one (or the system's) once its texts are here, the one before it until then. When
 * they do not come, the choice goes back, so Settings does not name a language the screen is not in.
 */
export function useShownLocale(load: (locale: Locale) => Promise<void> = loadLocale): Locale {
  const choice = useLocaleChoice();
  const wanted = resolveLocale(choice, navigator.languages);
  const ready = localeReady(wanted);
  const shown = useRef({ choice, locale: wanted });
  if (ready) shown.current = { choice, locale: wanted };
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (ready) return;
    let live = true;
    load(wanted).then(
      () => live && redraw(),
      () => live && localeStore().set(shown.current.choice),
    );
    return () => {
      live = false;
    };
  }, [ready, wanted, load]);
  return shown.current.locale;
}
