/** What the phone check asks the browser. Nothing here signs in, opens a room or sends anything about the device. */
import type { NotifyAnswer, WakeLockAnswer } from './report.ts';

const SOCKET_WAIT_MS = 10_000;

/** Opens a socket to the game server and closes it; the time it took, or null. No room and no player are involved. */
export function socketOpens(endpoint: string): Promise<number | null> {
  return new Promise((resolve) => {
    const from = performance.now();
    let ws: WebSocket;
    try {
      const url = new URL(`${endpoint.replace(/\/$/, '')}/`, location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(url);
    } catch {
      resolve(null);
      return;
    }
    const end = (ms: number | null): void => {
      clearTimeout(timer);
      resolve(ms);
      ws.close();
    };
    const timer = setTimeout(() => end(null), SOCKET_WAIT_MS);
    ws.onopen = () => end(Math.round(performance.now() - from));
    ws.onerror = () => end(null);
  });
}

/** Asks for the lock (from a tap: Safari grants it only then); the returned function tells how it went and lets go. */
export async function holdScreen(): Promise<() => WakeLockAnswer> {
  const api = (navigator as { readonly wakeLock?: WakeLock }).wakeLock;
  if (api === undefined) return () => 'none';
  try {
    const lock = await api.request('screen');
    return () => {
      const held = !lock.released;
      void lock.release().catch(() => undefined);
      return held ? 'held' : 'lost';
    };
  } catch {
    return () => 'refused';
  }
}

export const canNotify = (): boolean => 'Notification' in window && 'serviceWorker' in navigator;

/**
 * A notice of the phone's own, through the game's service worker (the same file and scope the game registers), so a
 * subscription the game already has here stays as it is.
 */
export async function showNotice(): Promise<NotifyAnswer> {
  if (!canNotify()) return 'none';
  try {
    if ((await Notification.requestPermission()) !== 'granted') return 'denied';
    await navigator.serviceWorker.register('/sw.js');
    const reg = await navigator.serviceWorker.getRegistration('/');
    if (reg === undefined) return 'failed';
    await waitActive(reg);
    await reg.showNotification('Rollisle', {
      body: 'Сповіщення працюють',
      icon: '/icon-192.png',
      tag: 'phone-check',
      // A tap comes back to this page, not to the hub in its place: the report lives only here.
      data: { url: location.pathname + location.search },
    });
    return 'shown';
  } catch {
    return 'failed';
  }
}

/** Not `serviceWorker.ready`: it waits for a worker without an end when none comes up. */
async function waitActive(reg: ServiceWorkerRegistration): Promise<void> {
  const until = performance.now() + 5_000;
  while (reg.active === null && performance.now() < until)
    await new Promise((r) => setTimeout(r, 100));
}

/** Chromium on Android names the phone; other browsers do not. */
export async function toldModel(): Promise<string> {
  interface UaData {
    getHighEntropyValues(hints: readonly string[]): Promise<Record<string, unknown>>;
  }
  const data = (navigator as { readonly userAgentData?: UaData }).userAgentData;
  if (data === undefined) return '';
  try {
    const v = await data.getHighEntropyValues(['model', 'platformVersion']);
    const model = typeof v['model'] === 'string' ? v['model'] : '';
    const os = typeof v['platformVersion'] === 'string' ? v['platformVersion'] : '';
    return model === '' ? '' : `${model}, Android ${os}`;
  } catch {
    return '';
  }
}

/** Bytes over the network since the page opened; null where the browser hides them. */
export function fetchedBytes(): number | null {
  const all = [
    ...performance.getEntriesByType('navigation'),
    ...performance.getEntriesByType('resource'),
  ] as PerformanceResourceTiming[];
  if (all.length === 0 || all.some((e) => (e.transferSize as number | undefined) === undefined))
    return null;
  return all.reduce((sum, e) => sum + e.transferSize, 0);
}
