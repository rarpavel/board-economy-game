/**
 * «Твій хід» while the match tab is hidden (issue 120 decision 6, UX v2 §4.4): a local notice through the service
 * worker, not a server push and not counted in the daily limit. Only with notifications granted and the «Твій хід»
 * switch on; gone once the tab is back or the turn has passed. iPhone Safari has no worker push outside the installed
 * app, so there it never shows (D168, UX v2.1). The desktop shell shows it without the worker (appNotice.ts).
 */
import { useEffect, useRef } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { PushApi } from '../net/push.ts';
import { appNotices, closeAppNotice, showAppNotice } from './appNotice.ts';
import { NOTICE_TITLE } from './notice.ts';
import { pushSupported } from './worker.ts';

const TAG = 'yourTurn';

const granted = (): boolean =>
  appNotices() || (pushSupported() && Notification.permission === 'granted');

async function registration(): Promise<ServiceWorkerRegistration | null> {
  try {
    return (await navigator.serviceWorker.getRegistration('/')) ?? null;
  } catch {
    return null;
  }
}

/**
 * Shows and closes run one after another, in the order asked. Each takes a few async steps, so without this a close
 * asked first (the cleanup of an effect run again: StrictMode, a remount on the own turn, a busy machine) could find
 * the notice that the next show has just put up, and close it.
 */
let pending: Promise<void> = Promise.resolve();
function inTurn(step: () => Promise<void>): void {
  pending = pending.then(step, step).catch(() => undefined);
}

async function closeNotice(): Promise<void> {
  if (appNotices()) return closeAppNotice();
  const reg = await registration();
  if (reg === null) return;
  for (const n of await reg.getNotifications({ tag: TAG }).catch(() => [])) n.close();
}

async function showNotice(text: string): Promise<void> {
  if (appNotices()) return showAppNotice(text, TAG);
  const reg = await registration();
  await reg
    ?.showNotification(NOTICE_TITLE, {
      body: text,
      tag: TAG,
      icon: '/icon-192.png',
      data: { url: location.pathname + location.search },
    })
    .catch(() => undefined);
}

export function useYourTurnNotice(myTurn: boolean, text: string): void {
  /** The «Твій хід» switch; on until the server says otherwise (its default). */
  const on = useRef(true);

  useEffect(() => {
    if (!granted()) return;
    let live = true;
    void TOKENS.get().then(async (token) => {
      if (token === null) return;
      const prefs = await new PushApi(ENDPOINT, token).prefs();
      if (live && prefs !== null) on.current = prefs.yourTurn;
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!myTurn || !granted()) return;
    if (document.visibilityState === 'hidden' && on.current) inTurn(() => showNotice(text));
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') inTurn(closeNotice);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      inTurn(closeNotice);
    };
  }, [myTurn, text]);
}
