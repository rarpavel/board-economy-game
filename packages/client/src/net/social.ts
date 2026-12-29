/**
 * Google, Apple and Discord in the browser (issue 109 decision 7, UX v2 §4.3 «Прив'язка входу»). The provider runs in
 * a popup so the screen behind it (the purchase card, the profile, onboarding) keeps its state:
 * 1. on the tap, a blank popup opens at once (a popup opened after an `await` is blocked);
 * 2. `startSocial` gets a one-use ticket on the player's session (a sign-in on a fresh device: on none, З1030);
 * 3. a form posts the ticket to the server's `/api/account/social/go` inside the popup (a top-level navigation, so
 *    the provider's cookies stay on the server's site and the browser sends our `Origin`);
 * 4. the server ends on `/auth-return.html#social=…` of this origin, which hands the result back over a
 *    BroadcastChannel and closes itself (the provider's pages cut `window.opener`).
 * The provider's pages also make `popup.closed` read true while the popup is still open (Cross-Origin-Opener-Policy),
 * so a closed popup says nothing: a flow ends with its result, with the next tap (a new flow replaces it, as
 * `cancelled`), or after the server's 10 minutes.
 * A `signedIn` result carries a one-use code: it is claimed here and its token becomes this device's session.
 * Without a popup (blocked) the same flow runs in this window; the return page then keeps the result in
 * sessionStorage and goes back to `/`, where `resumeSocialReturn` claims it.
 */
import {
  SOCIAL_RESULTS,
  type AccountApi,
  type SocialIntent,
  type SocialProvider,
  type SocialResult,
} from './account.ts';
import { hasAppSignIn } from '../app/nativeApp.ts';
import { cancelAppSocial, parseAppReturn, runAppSocial, settleAppReturn } from './appSocial.ts';

/** Provider names are brands: never translated. */
export const PROVIDER_NAMES: Readonly<Record<SocialProvider, string>> = {
  google: 'Google',
  apple: 'Apple',
  discord: 'Discord',
};

export const SOCIAL_CHANNEL = 'rl-social';
export const SOCIAL_RETURN_KEY = 'rl.socialReturn';
const POPUP_NAME = 'rl-social';
const POPUP_FEATURES = 'popup,width=480,height=680';
/** The server keeps a flow's hand-off this long (accounts/social.ts `SOCIAL_TTL_MS`). */
export const SOCIAL_FLOW_MS = 10 * 60_000;
/** Ends the flow still waiting, if any (a new tap replaces it). */
let current: ((r: SocialResult) => void) | null = null;
/** Counts `cancelSocial`, for a flow still waiting for its ticket. */
let cancels = 0;

/**
 * The player left the screen that started a flow (З1030): its result must not sign this device in behind their back.
 * What the provider answers later is never claimed.
 */
export function cancelSocial(): void {
  cancels += 1;
  current?.('cancelled');
  cancelAppSocial();
}

export interface SocialReturn {
  readonly result: SocialResult;
  readonly code: string | null;
}

/** The fragment of `/auth-return.html` (`social=…&code=…&popup=1`); null when it is not one. */
export function parseSocialReturn(fragment: string): SocialReturn | null {
  const p = new URLSearchParams(fragment.replace(/^#/, ''));
  const result = p.get('social');
  if (result === null || !(SOCIAL_RESULTS as readonly string[]).includes(result)) return null;
  const code = p.get('code');
  return {
    result: result as SocialResult,
    code: code !== null && /^[A-Za-z0-9]{32}$/.test(code) ? code : null,
  };
}

export interface SocialEnv {
  readonly open: (url: string, name: string, features: string) => Window | null;
  /** Posts `ticket` to `action` in the window called `target`. */
  readonly post: (action: string, target: string, ticket: string) => void;
  readonly channel: () => { onmessage: ((e: MessageEvent) => void) | null; close: () => void };
  readonly after: (ms: number, fn: () => void) => () => void;
}

const browserEnv: SocialEnv = {
  open: (url, name, features) => window.open(url, name, features),
  post: (action, target, ticket) => {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = action;
    form.target = target;
    form.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'ticket';
    input.value = ticket;
    form.appendChild(input);
    document.body.appendChild(form);
    form.submit();
    form.remove();
  },
  channel: () => new BroadcastChannel(SOCIAL_CHANNEL),
  after: (ms, fn) => {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
};

/** What the screen shows: the server's result, after a `signedIn` code was claimed (or `failed` if not). */
async function settle(api: AccountApi, r: SocialReturn): Promise<SocialResult> {
  if (r.result !== 'signedIn') return r.result;
  if (r.code === null) return 'failed';
  return (await api.claimSocial(r.code)) ? 'signedIn' : 'failed';
}

/**
 * Runs one provider flow. Call it straight from the tap handler, before any `await`, so the popup is allowed.
 * Resolves with the result; `cancelled` when the player closes the popup.
 */
export async function runSocial(
  api: AccountApi,
  endpoint: string,
  provider: SocialProvider,
  intent: SocialIntent,
  env: SocialEnv = browserEnv,
): Promise<SocialResult> {
  if (env === browserEnv && hasAppSignIn(navigator.userAgent))
    return runAppSocial(api, provider, intent);
  current?.('cancelled');
  const popup = env.open('about:blank', POPUP_NAME, POPUP_FEATURES);
  const before = cancels;
  const started = await api.startSocial(provider, intent, popup !== null);
  if (before !== cancels) {
    popup?.close();
    return 'cancelled';
  }
  if ('refused' in started) {
    popup?.close();
    return started.refused === 'inMatch' ? 'inMatch' : 'failed';
  }
  if (popup === null) {
    // Blocked: this window goes to the provider; the result comes back through `resumeSocialReturn`.
    env.post(`${endpoint}/api/account/social/go`, '_self', started.ticket);
    return new Promise<SocialResult>(() => undefined);
  }
  const channel = env.channel();
  return new Promise<SocialResult>((resolve) => {
    let over = false;
    let stop = (): void => undefined;
    const finish = (r: SocialResult): void => {
      if (over) return;
      over = true;
      if (current === finish) current = null;
      stop();
      channel.onmessage = null;
      channel.close();
      resolve(r);
    };
    current = finish;
    channel.onmessage = (e: MessageEvent) => {
      const r = typeof e.data === 'string' ? parseSocialReturn(e.data) : null;
      if (r === null || over) return;
      // From here only the claim ends the flow (a code is good once): a new tap no longer replaces it.
      channel.onmessage = null;
      if (current === finish) current = null;
      stop();
      void settle(api, r).then(finish);
    };
    stop = env.after(SOCIAL_FLOW_MS, () => finish('cancelled'));
    env.post(`${endpoint}/api/account/social/go`, POPUP_NAME, started.ticket);
  });
}

/** After a same-window flow or an app shell's cold start: the result the return page kept, claimed once; null = none. */
export async function resumeSocialReturn(
  api: AccountApi,
  storage: Pick<Storage, 'getItem' | 'removeItem'> = sessionStorage,
): Promise<SocialResult | null> {
  const raw = storage.getItem(SOCIAL_RETURN_KEY);
  if (raw === null) return null;
  storage.removeItem(SOCIAL_RETURN_KEY);
  // An app shell whose page was gone when the player came back from Google (net/appSocial.ts).
  const app = parseAppReturn(raw);
  if (app !== null) return settleAppReturn(api, app);
  const r = parseSocialReturn(raw);
  return r === null ? null : settle(api, r);
}
