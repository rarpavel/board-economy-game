/**
 * The page side of web push (issue 120 decisions 1, 3, 8): the service worker registration, the push texts it shows,
 * and turning push on and off for this browser. Only the root build registers the worker: the copies at
 * `/b/<build>/` (#72) are for finishing a match on an old machine and never ask for push.
 */
import type { Translate } from '../i18n/i18n.ts';
import type { PushApi } from '../net/push.ts';
import { NICK, TEXTS_CACHE, TEXTS_URL, type PushTexts } from './notice.ts';

const AT_ROOT = import.meta.env.BASE_URL === '/';

export function pushSupported(): boolean {
  return (
    AT_ROOT &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** Once per page load; a failure (private mode, old browser) only means no push and no install. */
export function registerWorker(): void {
  if (!AT_ROOT || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}

/** Templates in the current language; `{nick}` survives formatting as a literal for the worker to fill. */
export function pushTextsOf(t: Translate): PushTexts {
  return {
    friendInvite: t('ui.push.friendInvite', { nick: NICK }),
    friendInviteNoNick: t('ui.push.friendInviteNoNick'),
    rematch: t('ui.push.rematch', { nick: NICK }),
    rematchNoNick: t('ui.push.rematchNoNick'),
    weekly: t('ui.push.weekly'),
  };
}

export async function storePushTexts(texts: PushTexts): Promise<void> {
  if (!AT_ROOT || typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(TEXTS_CACHE);
    await cache.put(
      TEXTS_URL,
      new Response(JSON.stringify(texts), { headers: { 'Content-Type': 'application/json' } }),
    );
  } catch {
    // No Cache Storage (private mode): pushes then show the bare title.
  }
}

/** The VAPID key (base64url) as the bytes `pushManager.subscribe` wants. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    return (await reg?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

/** UX v2 §4.1 / texts-v1 §10 `push_permission.result`, plus `failed` when the browser or the server refused. */
export type EnableResult = 'granted' | 'denied' | 'dismissed' | 'failed';

/** The system prompt, then the browser's subscription, then the server. Call only from a tap («Так», Settings). */
export async function enablePush(api: PushApi, publicKey: string): Promise<EnableResult> {
  if (!pushSupported()) return 'failed';
  let permission: NotificationPermission;
  try {
    permission = await Notification.requestPermission();
  } catch {
    return 'failed';
  }
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'dismissed';
  try {
    registerWorker();
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(publicKey),
      }));
    const json = sub.toJSON();
    const p256dh = json.keys?.['p256dh'];
    const auth = json.keys?.['auth'];
    if (json.endpoint === undefined || p256dh === undefined || auth === undefined) return 'failed';
    return (await api.subscribe({ endpoint: json.endpoint, keys: { p256dh, auth } }))
      ? 'granted'
      : 'failed';
  } catch {
    return 'failed';
  }
}

/** «Вимкнути все»: every browser of the user on the server, then this browser's own subscription. */
export async function disablePush(api: PushApi): Promise<boolean> {
  const ok = await api.unsubscribe(null);
  if (ok) await (await currentSubscription())?.unsubscribe().catch(() => false);
  return ok;
}
