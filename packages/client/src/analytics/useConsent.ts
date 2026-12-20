import { useSyncExternalStore } from 'react';
import type { Analytics, Consent } from './analytics.ts';

/** The device's consent state, re-read whenever the card or Settings change it. */
export function useConsent(a: Analytics): Consent {
  return useSyncExternalStore(
    (fn) => a.subscribe(fn),
    () => a.consent(),
  );
}
