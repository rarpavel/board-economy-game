/**
 * Google in the app shells (ADR 0010, docs/specs/109-app-google-sign-in.md). The shell sends foreign addresses to the
 * system browser, so the page only opens Google's address; `/app-return.html` there opens the app again, and the shell
 * hands the one-use code to `window.rollisleSignInReturn` as `app=<code>` or `app-error=<cancelled|failed>`. When
 * the page is not there (Android closed the app meanwhile) the shell opens `/auth-return.html#app=<code>` instead and
 * `resumeSocialReturn` (net/social.ts) claims it at the start. The code is worth something only with this device's
 * session, so a planted one does nothing. A device without a session (З1030) proves itself with the key its start got,
 * kept on the device until the claim: the app may be closed while the player is at Google.
 */
import { deviceStorage } from '../app/storage.ts';
import type { AccountApi, SocialIntent, SocialProvider, SocialResult } from './account.ts';

declare global {
  interface Window {
    /** Called by the shells (apps/mobile MainActivity.java, apps/desktop main.cjs); true = taken. */
    rollisleSignInReturn?: (fragment: string) => boolean;
  }
}

/** The server keeps a flow this long (accounts/social.ts `SOCIAL_TTL_MS`). */
const FLOW_MS = 10 * 60_000;

const KEY = 'rl.appSignInKey';

/** Keeps the key of the newest flow; null (a flow on a session) forgets the older one. */
function keepKey(key: string | null): void {
  try {
    if (key === null) deviceStorage().removeItem(KEY);
    else deviceStorage().setItem(KEY, key);
  } catch {
    // Nothing kept: the claim is refused and the player taps again.
  }
}

/** The return the screen waits for, if any. */
let waiting: ((back: AppReturn) => void) | null = null;
/** Counts `cancelAppSocial`, for a flow whose start has not answered yet. */
let cancels = 0;

/** The player left the screen that started the flow: its return, if it comes, is worth nothing (the key is gone). */
export function cancelAppSocial(): void {
  cancels += 1;
  waiting?.({ error: 'cancelled' });
}

export type AppReturn = { readonly code: string } | { readonly error: 'cancelled' | 'failed' };

export function parseAppReturn(fragment: string): AppReturn | null {
  const p = new URLSearchParams(fragment.replace(/^#/, ''));
  const code = p.get('app');
  if (code !== null) return /^[A-Za-z0-9]{32}$/.test(code) ? { code } : null;
  const error = p.get('app-error');
  return error === 'cancelled' || error === 'failed' ? { error } : null;
}

export function settleAppReturn(api: AccountApi, back: AppReturn): Promise<SocialResult> {
  const key = deviceStorage().getItem(KEY);
  keepKey(null);
  return 'code' in back ? api.claimAppSocial(back.code, key) : Promise.resolve(back.error);
}

/** One flow; a new tap replaces the one still waiting (`cancelled`), as in the browser. */
export async function runAppSocial(
  api: AccountApi,
  provider: SocialProvider,
  intent: SocialIntent,
  open: (url: string) => void = (url) => void window.open(url, '_blank', 'noopener'),
): Promise<SocialResult> {
  waiting?.({ error: 'cancelled' });
  const before = cancels;
  const started = await api.startAppSocial(provider, intent);
  if (before !== cancels) return 'cancelled';
  if ('refused' in started) return started.refused;
  waiting?.({ error: 'cancelled' });
  keepKey(started.key);
  return new Promise<SocialResult>((resolve) => {
    const finish = (back: AppReturn): void => {
      if (waiting === finish) waiting = null;
      clearTimeout(timer);
      void settleAppReturn(api, back).then(resolve, () => resolve('failed'));
    };
    const timer = setTimeout(() => finish({ error: 'cancelled' }), FLOW_MS);
    waiting = finish;
    open(started.url);
  });
}

/**
 * Takes the returns from the shell for as long as the page lives. `onSettled`: a return no screen waits for (the page
 * was reloaded meanwhile) that changed the player.
 */
export function listenAppReturn(api: AccountApi, onSettled: (r: SocialResult) => void): void {
  window.rollisleSignInReturn = (fragment) => {
    const back = parseAppReturn(fragment);
    if (back === null) return true;
    if (waiting !== null) waiting(back);
    else
      void settleAppReturn(api, back).then(
        (r) => {
          if (r === 'signedIn' || r === 'linked') onSettled(r);
        },
        () => undefined,
      );
    return true;
  };
}
