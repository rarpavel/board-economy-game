/**
 * «Твій хід» while the match tab is hidden (issue 120 decision 6, UX v2 §4.4): a local notice through the service
 * worker, not a server push and not counted in the daily limit. Only with notifications granted and the «Твій хід»
 * switch on; gone once the tab is back or the turn has passed. iPhone Safari has no worker push outside the installed
 * app, so there it never shows (D168, UX v2.1).
 */
import { useEffect, useRef } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { PushApi } from '../net/push.ts';
import { NOTICE_TITLE } from './notice.ts';
import { pushSupported } from './worker.ts';

const TAG = 'yourTurn';

const granted = (): boolean => pushSupported() && Notification.permission === 'granted';

async function registration(): Promise<ServiceWorkerRegistration | null> {
  try {
    return (await navigator.serviceWorker.getRegistration('/')) ?? null;
  } catch {
    return null;
  }
}

async function closeNotice(): Promise<void> {
  const reg = await registration();
  if (reg === null) return;
  for (const n of await reg.getNotifications({ tag: TAG }).catch(() => [])) n.close();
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
    if (document.visibilityState === 'hidden' && on.current) {
      void registration().then((reg) =>
        reg
          ?.showNotification(NOTICE_TITLE, {
            body: text,
            tag: TAG,
            icon: '/icon-192.png',
            data: { url: location.pathname + location.search },
          })
          .catch(() => undefined),
      );
    }
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') void closeNotice();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void closeNotice();
    };
  }, [myTurn, text]);
}
