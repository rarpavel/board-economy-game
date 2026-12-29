/**
 * The service worker (issue 120 decisions 1, 5, 6): shows a server push in the app's language and opens its route on
 * click; the match page also shows its local «Твій хід» notice through it. Without a network it opens the copy of the
 * game kept on the device (spec §25 З980, offline/serve.ts); with one it only passes the page itself through. Built on its own into `/sw.js`
 * (vite.config.ts), so it must stay a classic script: everything it needs comes from `notice.ts` and `serve.ts`,
 * inlined.
 */
import {
  noticeOf,
  parsePushPayload,
  parsePushTexts,
  NOTICE_TITLE,
  TEXTS_CACHE,
  TEXTS_URL,
  type PushTexts,
} from './notice.ts';
import { OfflineCopy } from '../offline/serve.ts';

// The DOM lib types `self` as a window; the few worker APIs used here are typed by hand.
interface ExtendableEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface PushEvent extends ExtendableEvent {
  readonly data: { json(): unknown } | null;
}
interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  respondWith(r: Promise<Response>): void;
}
interface NotificationClickEvent extends ExtendableEvent {
  readonly notification: { readonly data: unknown; close(): void };
}
interface WindowClient {
  readonly url: string;
  focus(): Promise<unknown>;
  navigate(url: string): Promise<WindowClient | null>;
}
interface WorkerScope {
  readonly location: Location;
  readonly registration: {
    showNotification(title: string, options: NotificationOptions): Promise<void>;
  };
  readonly clients: {
    matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<WindowClient[]>;
    openWindow(url: string): Promise<unknown>;
    claim(): Promise<void>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', fn: (e: ExtendableEvent) => void): void;
  addEventListener(type: 'fetch', fn: (e: FetchEvent) => void): void;
  addEventListener(type: 'push', fn: (e: PushEvent) => void): void;
  addEventListener(type: 'notificationclick', fn: (e: NotificationClickEvent) => void): void;
}

const sw = self as unknown as WorkerScope;

async function storedTexts(): Promise<PushTexts | null> {
  try {
    const res = await (await caches.open(TEXTS_CACHE)).match(TEXTS_URL);
    return res === undefined ? null : parsePushTexts(await res.json());
  } catch {
    return null;
  }
}

async function showPush(data: unknown): Promise<void> {
  const payload = parsePushPayload(data);
  // A push the app cannot read still has to show something (userVisibleOnly); it opens the hub.
  if (payload === null) {
    await sw.registration.showNotification(NOTICE_TITLE, { data: { url: '/' } });
    return;
  }
  const n = noticeOf(payload, await storedTexts());
  // `renotify`: the next friend's invite takes the place of an unread one and still sounds (spec §25 З560).
  const options: NotificationOptions & { readonly renotify: boolean } = {
    body: n.body,
    tag: n.tag,
    renotify: true,
    icon: '/icon-192.png',
    data: { url: n.url },
  };
  await sw.registration.showNotification(n.title, options);
}

/** A tab already on that page is focused (the match tab for «Твій хід»); else a tab of the app goes there; else a new one. */
async function open(path: string): Promise<void> {
  const target = new URL(path, sw.location.origin);
  if (target.origin !== sw.location.origin) return;
  const tabs = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const same = tabs.find((c) => c.url === target.href);
  if (same !== undefined) {
    await same.focus();
    return;
  }
  for (const c of tabs) {
    try {
      const moved = await c.navigate(target.href);
      if (moved !== null) {
        await moved.focus();
        return;
      }
    } catch {
      // Not controlled by this worker: try the next tab or open a new one.
    }
  }
  await sw.clients.openWindow(target.href);
}

// No navigation preload: the browser would ask twice for every page the worker leaves alone, and a sign-in's return
// (`/api/auth/callback/…`) works only once.
sw.addEventListener('activate', (e) => e.waitUntil(sw.clients.claim()));

const copy = new OfflineCopy({
  origin: sw.location.origin,
  onLine: () => navigator.onLine,
  copies: caches,
});

sw.addEventListener('install', (e) => {
  copy.installed();
  e.waitUntil(sw.skipWaiting());
});

sw.addEventListener('fetch', (e) => {
  const { request } = e;
  const answer = copy.answer(
    {
      method: request.method,
      mode: request.mode,
      range: request.headers.has('range'),
      url: request.url,
    },
    () => fetch(request),
  );
  if (answer !== null) e.respondWith(answer);
});

sw.addEventListener('push', (e) => {
  let data: unknown;
  try {
    data = e.data?.json() ?? null;
  } catch {
    data = null;
  }
  e.waitUntil(showPush(data));
});

sw.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data as { url?: unknown } | null)?.url;
  e.waitUntil(open(typeof url === 'string' && url.startsWith('/') ? url : '/'));
});
