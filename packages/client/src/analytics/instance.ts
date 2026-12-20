/** The page's analytics (issue 100): this build's server, the guest token and the device storage. */
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { deviceStorage } from '../app/storage.ts';
import { localeStore, resolveLocale } from '../i18n/localeSettings.ts';
import { isStandalone } from '../push/ask.ts';
import { Analytics, appVersionOf } from './analytics.ts';

let instance: Analytics | null = null;

function platform(): 'pwa' | 'web' {
  try {
    return isStandalone() ? 'pwa' : 'web';
  } catch {
    return 'web';
  }
}

export function analytics(): Analytics {
  if (instance !== null) return instance;
  instance = new Analytics({
    endpoint: ENDPOINT,
    tokens: TOKENS,
    storage: deviceStorage(),
    platform: platform(),
    appVersion: appVersionOf(import.meta.env.VITE_RELEASE),
    // New on every launch: it ties the events of one visit, never the device.
    sessionId: crypto.randomUUID(),
    locale: () => resolveLocale(localeStore().get(), navigator.languages),
  });
  return instance;
}
